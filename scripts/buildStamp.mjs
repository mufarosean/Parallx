// scripts/buildStamp.mjs — is dist/ already the build of the code on disk?
//
// The launchers rebuilt the whole renderer at every start, so the window
// waited for a build that nearly always produced the same files. The build
// now leaves a stamp: a fingerprint of everything it read, taken before it
// started, and the size of every file it wrote. A launch builds only when
// either differs (scripts/prelaunch.mjs).
//
// The fingerprint is each file's path, size and modified time, so an edit, a
// pull, an added, deleted or renamed file, and an install all change it.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT_DIR = 'dist/renderer';
const STAMP = 'dist/.build-stamp.json';

/** What the build reads: the source, its own scripts, and (by the lockfile npm leaves) the installed packages. */
export const BUILD_INPUTS = [
  'src',
  'scripts/build.mjs',
  'scripts/buildStamp.mjs',
  'scripts/vendorBundles.mjs',
  'scripts/sourceMapIgnoreList.mjs',
  'package.json',
  'tsconfig.json',
  'node_modules/.package-lock.json',
];

/** Every file at or under `rel`, sorted; nothing when it does not exist. */
function filesAt(root, rel) {
  const stat = statSync(path.join(root, rel), { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory()) return [{ rel, stat }];
  return readdirSync(path.join(root, rel)).sort().flatMap((name) => filesAt(root, `${rel}/${name}`));
}

export function fingerprintInputs(root) {
  const hash = createHash('sha256');
  for (const input of BUILD_INPUTS) {
    for (const { rel, stat } of filesAt(root, input)) hash.update(`${rel}|${stat.size}|${stat.mtimeMs}\n`);
  }
  return hash.digest('hex');
}

const outputSizes = (root) => Object.fromEntries(filesAt(root, OUT_DIR).map(({ rel, stat }) => [rel, stat.size]));

/** Called as a build starts: until it finishes there is no valid build. Returns the fingerprint to finish with. */
export function beginBuild(root) {
  rmSync(path.join(root, STAMP), { force: true });
  return fingerprintInputs(root);
}

/** Called when a build has written everything. `mode` is 'development' or 'production'. */
export function finishBuild(root, inputs, mode) {
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  writeFileSync(path.join(root, STAMP), JSON.stringify({ mode, inputs, outputs: outputSizes(root) }));
}

/** True when dist/ holds a finished development build of exactly the code on disk. */
export function isBuildCurrent(root) {
  let stamp;
  try { stamp = JSON.parse(readFileSync(path.join(root, STAMP), 'utf8')); } catch { return false; }
  if (stamp?.mode !== 'development' || !stamp.outputs?.[`${OUT_DIR}/main.js`]) return false;
  const now = outputSizes(root);
  if (Object.entries(stamp.outputs).some(([rel, size]) => now[rel] !== size)) return false;
  return stamp.inputs === fingerprintInputs(root);
}
