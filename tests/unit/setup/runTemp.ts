// The unit tests' temporary files: one folder a run, removed when it ends,
// and what a killed run left is removed by the next. Before, each test wrote
// to the system's temp folder and about one in six files never cleaned up.
import fs from 'node:fs';
import path from 'node:path';

const BASE = path.resolve(import.meta.dirname, '../../../test-results/unit-temp');
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
const remove = (dir: string): void => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* held open: the next run has it */ } };

export default function setup(): () => void {
  fs.mkdirSync(BASE, { recursive: true });
  for (const name of fs.readdirSync(BASE)) if (!alive(Number(name))) remove(path.join(BASE, name));
  const dir = path.join(BASE, String(process.pid));
  fs.mkdirSync(dir, { recursive: true });
  // The workers inherit it, and os.tmpdir() reads it.
  for (const k of ['TEMP', 'TMP', 'TMPDIR']) process.env[k] = dir;
  return () => remove(dir);
}
