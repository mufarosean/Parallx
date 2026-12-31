import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // Playwright empties its output folder at every start: never the shared test-results itself.
  outputDir: './test-results/e2e',
  globalSetup: './tests/unit/setup/runTemp.ts',
  timeout: 60_000,
  retries: 0,
  workers: 1, // Electron tests must be serial
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'on-first-retry',
  },
});
