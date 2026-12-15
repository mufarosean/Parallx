// A Mini-App asks for the GPU (WebGPU) and says what it got. Run hidden, on
// the machine whose GPU is in question:
//
//   node tests/probes/mini-app-webgpu-check.mjs            (Windows: as is)
//   xvfb-run -a node tests/probes/mini-app-webgpu-check.mjs (Linux)
//
// Prints: whether the frame is a secure context, whether navigator.gpu is
// there, the adapter (vendor, architecture, limits) and whether a compute
// shader ran (a sum over 65536 numbers on the GPU), and which backend three's
// WebGPU renderer chose. Exit 0 when the GPU computed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
// What a launch would install first (the library shelf), and the build this runs.
for (const script of ['scripts/ensure-deps.mjs', 'scripts/build.mjs']) {
  const r = spawnSync(process.execPath, [script], { cwd: repo, stdio: 'inherit' });
  if (r.status !== 0) { console.log(JSON.stringify({ probeError: `${script} failed` })); process.exit(1); }
}
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-webgpu-check'));
const appRoot = path.join(root, 'app'); const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE; delete env.PARALLX_SHOW_WINDOW; // hidden, always

const SRC = `title: GPU Check
use: three
<pre id="o">waiting</pre>
<script>
(async () => {
  const say = (x) => { o.textContent = JSON.stringify(x); };
  const r = { secure: isSecureContext, gpu: 'gpu' in navigator };
  // three's GPU renderer, on its own: a missing library must not hide the GPU's own answer.
  try {
    const THREE = await import('three/webgpu');
    const rend = new THREE.WebGPURenderer({ canvas: document.createElement('canvas') }); await rend.init();
    r.threeBackend = rend.backend?.isWebGPUBackend ? 'webgpu' : 'webgl';
  } catch (e) { r.threeBackend = 'failed: ' + String(e && e.message || e).slice(0, 160); }
  if (!r.gpu) return say(r);
  try {
    const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!a) return say({ ...r, adapter: null });
    const info = a.info ?? {};
    r.adapter = { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, maxBuffer: a.limits.maxBufferSize, maxWorkgroup: a.limits.maxComputeWorkgroupSizeX };
    const dev = await a.requestDevice();
    const N = 65536, data = new Uint32Array(N).map((_, i) => i + 1);
    const buf = dev.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
    new Uint32Array(buf.getMappedRange()).set(data); buf.unmap();
    const out = dev.createBuffer({ size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = dev.createBuffer({ size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const mod = dev.createShaderModule({ code: '@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var<storage, read_write> s: atomic<u32>; @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3<u32>) { atomicAdd(&s, a[id.x] % 1000u); }' });
    const pipe = dev.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
    const bind = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: { buffer: out } }] });
    const enc = dev.createCommandEncoder(); const pass = enc.beginComputePass(); pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(N / 256); pass.end();
    enc.copyBufferToBuffer(out, 0, read, 0, 4); dev.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const got = new Uint32Array(read.getMappedRange())[0];
    let want = 0; for (let i = 1; i <= N; i++) want += i % 1000;
    r.computed = got === want; r.sum = got;
  } catch (e) { r.error = String(e && e.message || e); }
  say(r);
})();
</script>`;

let app; let result = null;
try {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  const page = await app.firstWindow();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  for (let i = 0; i < 200 && !(await page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock'))); i++) await new Promise((r) => setTimeout(r, 300));
  await page.evaluate((src) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('canvas.newPageWithBlock', 'parallx.chat.app', { src }, 'GPU Check'), SRC);
  const pre = page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]').first().frameLocator('iframe').locator('#o');
  let last = null;
  for (let i = 0; i < 60; i++) { const t = await pre.textContent({ timeout: 2000 }).catch(() => null); last = t; if (t && t !== 'waiting') { result = JSON.parse(t); break; } await new Promise((r) => setTimeout(r, 500)); }
  if (!result) result = { probeError: last === null ? 'the app block or its frame never appeared' : 'the app never answered (it still says "waiting")' };
} catch (e) { result = { probeError: String(e?.message ?? e).split('\n')[0] }; }
finally { await app?.close().catch(() => {}); }
console.log(JSON.stringify(result, null, 2));
process.exit(result?.computed ? 0 : 1);
