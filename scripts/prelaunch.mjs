// scripts/prelaunch.mjs — what every launcher runs before the app: install
// what a pull added, then build if the code changed since the last build.
// With neither to do it takes a fraction of a second.
import path from 'node:path';
import { installStaleDependencies } from './ensure-deps.mjs';
import { isBuildCurrent } from './buildStamp.mjs';

installStaleDependencies();
if (!isBuildCurrent(path.resolve(import.meta.dirname, '..'))) await import('./build.mjs');
