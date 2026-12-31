// leaves-nothing-behind-probe.mjs — the app's temporary files stay in its own folder and go when
// it closes; after a kill the next start clears them, and a memory copy of its own crash with them.
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const copies = path.join(root, 'copies');
const tmp = path.join(appRoot, 'data', 'tmp');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), copies]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), PARALLX_CRASH_COPIES_DIR: copies, PARALLX_ERASE_IN_TEST: '1' };
delete env.ELECTRON_RUN_AS_NODE;

const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const sessions = () => (existsSync(tmp) ? readdirSync(tmp) : []);
const until = async (test, ms = 15_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (test()) return true; await new Promise((r) => setTimeout(r, 100)); } return test(); };
async function launch() {
  const app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90_000 });
  const page = await app.firstWindow();
  await page.route(/:11434\//, (r) => r.abort());
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  return { app, page };
}

/** A memory copy as Windows writes one, of a program at `program`. */
function crashCopy(program) {
  const name = Buffer.from(program, 'utf16le');
  const b = Buffer.alloc(400);
  b.write('MDMP', 0, 'latin1'); b.writeUInt32LE(1, 8); b.writeUInt32LE(32, 12);
  b.writeUInt32LE(4, 32); b.writeUInt32LE(112, 36); b.writeUInt32LE(100, 40); b.writeUInt32LE(1, 100); b.writeUInt32LE(400, 124);
  const len = Buffer.alloc(4); len.writeUInt32LE(name.length);
  return Buffer.concat([b, len, name]);
}

try {
  await fs.mkdir(path.join(tmp, 'session-999999-1'), { recursive: true });
  await fs.writeFile(path.join(tmp, 'session-999999-1', 'half a picture.tmp'), 'x');
  await fs.writeFile(path.join(copies, 'python.exe.1.dmp'), crashCopy(path.join(appRoot, 'python.exe')));
  await fs.writeFile(path.join(copies, 'python.exe.2.dmp'), crashCopy('C:\\Elsewhere\\python.exe'));

  let { app, page } = await launch();
  const own = await app.evaluate(({ app: a }) => ({ temp: a.getPath('temp'), env: process.env.TEMP, pid: process.pid }));
  check('the app\'s temp folder is in its own data', own.temp.startsWith(tmp) && own.env === own.temp, own);
  const child = process.platform === 'win32' ? (await page.evaluate(() => window.parallxElectron.terminal.exec('$env:TEMP', { timeout: 15000 }))).stdout.trim() : own.temp;
  check('a program it starts writes there too', child === own.temp, child);
  check('what a crashed run left is cleared', await until(() => sessions().length === 1), sessions());
  check('the memory copy of its own crash is erased, another program\'s is not', await until(() => readdirSync(copies).join() === 'python.exe.2.dmp'), readdirSync(copies));
  const log = await fs.readFile(path.join(appRoot, 'data/logs/crashes.log'), 'utf8');
  check('and the crash is written down', log.includes('crash-copy-erased'), log.slice(-300));
  await fs.writeFile(path.join(copies, 'python.exe.3.dmp'), crashCopy(path.join(appRoot, 'python.exe')));
  check('a crash while the app is open is erased as well', await until(() => !existsSync(path.join(copies, 'python.exe.3.dmp')), 25_000), readdirSync(copies));
  // Only that the app's own opener is in place: opening anything for real puts a window on the user's screen.
  // sessionTemp.test.ts holds what it does.
  const opener = await app.evaluate(({ shell }) => ['openPath', 'openExternal'].map((n) => !String(shell[n]).includes('[native code]')));
  check('what opens another program goes through the app\'s own opener', opener.every(Boolean), opener);

  // A delete that must leave nothing: overwritten, then gone; one in use waits its turn.
  const secret = path.join(workspace, 'secret.bin'); const busy = path.join(workspace, 'busy.bin'); const kept = path.join(workspace, 'kept.bin');
  for (const f of [secret, busy, kept]) await fs.writeFile(f, Buffer.alloc(3_000_000, 'SECRET'));
  const erase = (f) => page.evaluate((p) => window.parallxElectron.fs.delete(p, { useTrash: false, secure: true }), f);
  const took = await erase(secret);
  check('a secure delete takes the file and it leaves the disk', took.secure === 'erasing' && await until(() => !existsSync(secret)), took);
  check('and nothing beside it', existsSync(kept));
  check('a file that is not there says so', (await erase(secret)).error?.code === 'ENOENT');
  const queue = path.join(appRoot, 'data/chromium-cache/erase-queue.json');
  const holder = spawn('powershell', ['-NoProfile', '-Command', `$h=[IO.File]::Open('${busy}','Open','Read','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $h.Close()`], { windowsHide: true });
  await new Promise((r) => holder.stdout.once('data', r));
  await erase(busy);
  check('a file in use is written down to be erased later', await until(() => existsSync(queue)) && existsSync(busy));

  await fs.writeFile(path.join(own.temp, 'fragment.tmp'), 'x');
  await app.close();
  // The folder itself may stay, empty, until the next start: Chromium holds a file in it to the last.
  const files = () => sessions().flatMap((s) => readdirSync(path.join(tmp, s), { recursive: true, withFileTypes: true })).filter((e) => !e.isDirectory()).map((e) => e.name);
  check('closing the app leaves no file in the folder', await until(() => files().length === 0), files());

  holder.stdin.write('\n'); await new Promise((r) => holder.once('exit', r));
  ({ app, page } = await launch());
  check('and the next start erases it', await until(() => !existsSync(busy) && !existsSync(queue)), { busy: existsSync(busy), queue: existsSync(queue) });
  const killed = await app.evaluate(() => ({ pid: process.pid, temp: process.env.TEMP }));
  await fs.writeFile(path.join(killed.temp, 'fragment.tmp'), 'x');
  if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(killed.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(killed.pid, 'SIGKILL');
  await app.close().catch(() => {});
  check('a killed app leaves its folder', existsSync(path.join(killed.temp, 'fragment.tmp')), sessions());
  ({ app, page } = await launch());
  check('and the next start clears it', await until(() => !existsSync(killed.temp)), sessions());
  await app.close();
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
}
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
process.exitCode = problems.length ? 1 : 0;
