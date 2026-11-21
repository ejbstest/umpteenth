/**
 * M7 performance budgets, on the production build:
 * - First contentful paint under 1.5 s on a mid laptop profile: this machine's CPU slowed 2×, and a
 *   10 Mbps, 40 ms connection (Lighthouse's desktop network), with an empty cache.
 * - A 50 MB export analyzed with the rules only in under 30 s, from choosing the file to the report.
 * - The page stays responsive throughout: no main-thread task over 200 ms.
 */
import { LargeChatGptExport } from '@afterword/fixtures';
import { expect, test } from '@playwright/test';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';

test('first contentful paint is under 1.5 s on a mid laptop profile, without layout shift', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (10 * 1024 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  const samples: number[] = [];
  const shifts: number[] = [];
  for (let i = 0; i < 3; i++) {
    await page.goto('/', { waitUntil: 'load' });
    const fcp = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          new PerformanceObserver((list) => {
            const e = list.getEntriesByName('first-contentful-paint')[0];
            if (e) resolve(e.startTime);
          }).observe({ type: 'paint', buffered: true });
        }),
    );
    samples.push(fcp);
    // Fonts arrive after first paint; the size-adjusted fallbacks keep the text from jumping.
    await page.waitForTimeout(800);
    shifts.push(
      await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            let total = 0;
            new PerformanceObserver((list) => {
              for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) total += e.value;
            }).observe({ type: 'layout-shift', buffered: true });
            setTimeout(() => resolve(total), 100);
          }),
      ),
    );
    // Each visit starts cold: no service worker, no cache.
    await page.evaluate(async () => {
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      for (const k of await caches.keys()) await caches.delete(k);
    });
  }
  const median = samples.sort((a, b) => a - b)[1]!;
  console.log(`First contentful paint: ${samples.map((s) => Math.round(s)).join(', ')} ms (median ${Math.round(median)} ms)`);
  console.log(`Layout shift: ${shifts.map((x) => x.toFixed(3)).join(', ')}`);
  expect(median).toBeLessThan(1500);
  expect(Math.max(...shifts)).toBeLessThan(0.1);
});

test('a 50 MB export is analyzed in under 30 s with no main-thread task over 200 ms', async ({ page }, info) => {
  test.setTimeout(180_000);
  const file = info.outputPath('conversations.json');
  const gen = new LargeChatGptExport({ targetBytes: 50 * 1024 * 1024, seed: 7, chunkBytes: 4 << 20 });
  const out = createWriteStream(file);
  for (const chunk of gen.chunks()) if (!out.write(chunk)) await once(out, 'drain');
  out.end();
  await once(out, 'finish');
  console.log(`Export: ${(gen.bytes / 1024 / 1024).toFixed(1)} MB, ${gen.conversations.toLocaleString('en-US')} conversations, ${gen.messages.toLocaleString('en-US')} messages`);

  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__long.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/import');
  await page.locator('main').waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => ((window as unknown as { __long: number[] }).__long.length = 0));

  const t0 = Date.now();
  await page.getByTestId('file-input').setInputFiles(file);
  const run = page.getByRole('button', { name: /^Run the audit on [\d,]+ conversations/ });
  await run.waitFor({ timeout: 60_000 });
  const parsed = Date.now() - t0;
  await run.click();
  await expect(page).toHaveURL(/\/report$/, { timeout: 60_000 });
  await expect(page.getByRole('img', { name: /^Signature chart of [\d,]+ conversations/ })).toBeVisible();
  const total = Date.now() - t0;
  // Let the Signature finish drawing in, then read every long task since the file was chosen.
  await page.waitForTimeout(1500);
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
  const worst = Math.max(0, ...long);
  console.log(`Read in ${(parsed / 1000).toFixed(1)} s, report in ${(total / 1000).toFixed(1)} s; ${long.length} tasks over 50 ms, longest ${Math.round(worst)} ms`);
  expect(total).toBeLessThan(30_000);
  expect(worst).toBeLessThan(200);
});
