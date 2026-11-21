import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:5180', trace: 'retain-on-failure' },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/__baselines__/{testFilePath}/{arg}-{projectName}-{platform}{ext}',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 } }],
  webServer: [
    {
      // The app.
      command: 'pnpm --filter @afterword/web exec vite --port 5180 --strictPort',
      url: 'http://localhost:5180',
      reuseExistingServer: !process.env.CI,
    },
    {
      // The reference design, rendered without its canvas runtime (e2e/harness/reference.html).
      command: 'pnpm exec vite --config e2e/harness/vite.config.ts --port 5179 --strictPort',
      url: 'http://localhost:5179/reference.html',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
