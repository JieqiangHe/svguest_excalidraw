import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  reporter: 'line',
  timeout: 45000,
  expect: { timeout: 8000 },
  workers: 2,
  fullyParallel: true,
  use: {
    browserName: 'chromium',
    viewport: { width: 1100, height: 740 },
    acceptDownloads: true,
  },
});
