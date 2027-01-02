# scripts

`build.mjs` bundles the renderer (esbuild); `vendorBundles.mjs` lists the
libraries that build as their own bundles and load on first use;
`build-icon-registry.mjs` generates `src/ui/iconRegistry.generated.ts`
from lucide; `bundle-study.mjs` builds `ext/study/main.js` from its sources;
`package-extension.mjs <folder>` packages an extension as a `.plx`;
`patch-deps.mjs` runs after install;
`dead-code-sweep.mjs` (`npm run sweep`) lists files, services, commands,
functions, settings and styles that nothing uses, in about ten seconds; the `verify-*.mjs` scripts drive the
Python and notebook bridges by hand. `Parallx.bat` and `Parallx.vbs`
start the app on Windows. Every launcher runs `prelaunch.mjs` first: it
installs what a pull added (`ensure-deps.mjs`) and builds only when the code
changed since the last build (`buildStamp.mjs`).
