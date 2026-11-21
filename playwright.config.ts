import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:5180', trace: 'retain-on-failure' },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/__baselines__/{testFilePath}/{arg}-{projectName}-{platform}{ext}',
  projects: [
    { name: 'chromium', testIgnore: 'prod/**', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 } },
    // The built app with its real security headers, service worker and policy (e2e/prod).
    { name: 'production', testMatch: 'prod/**/*.spec.ts', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1, baseURL: 'http://localhost:5181' } },
  ],
  webServer: [
    {
      // The app.
      command: 'pnpm --filter @umpteenth/web exec vite --port 5180 --strictPort',
      url: 'http://localhost:5180',
      reuseExistingServer: !process.env.CI,
    },
    {
      // The production build, served with the headers from netlify.toml.
      command: 'pnpm --filter @umpteenth/web build && pnpm --filter @umpteenth/web exec vite preview --port 5181 --strictPort',
      url: 'http://localhost:5181',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // The reference design, rendered without its canvas runtime (e2e/harness/reference.html).
      command: 'pnpm exec vite --config e2e/harness/vite.config.ts --port 5179 --strictPort',
      url: 'http://localhost:5179/reference.html',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
